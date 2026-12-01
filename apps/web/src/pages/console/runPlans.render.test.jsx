// RUN PLANS IN THE CONSOLE, drawn (ROADMAP Stage 2 24c; spec Part 6 §16.6). Only the network is mocked:
// what staff see is read off the real page.
//
// The worst thing the screen could do: save a run to a day staff did not open, or lay a change over one
// somebody else made meanwhile, so every save is checked against the day and the version it was made on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const svc = {
  list: vi.fn(), get: vi.fn(), create: vi.fn(), rename: vi.fn(), remove: vi.fn(), putDay: vi.fn(),
  given: vi.fn(), groups: vi.fn(), givePreview: vi.fn(), give: vi.fn(), stop: vi.fn(),
};
const NOBODY = { gets: 0, groups: [], chosen: 0, members: [] };
const orgApi = { getMine: vi.fn() };
vi.mock('../../api/runPlansApi', () => ({ runPlansService: svc }));
vi.mock('../../api/orgsApi', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, orgService: orgApi };
});

const RunPlans = (await import('./RunPlans')).default;
const { resetConsoleOrgs } = await import('./consoleOrgs');

const ORG = {
  id: 'g1',
  slug: 'iron-house',
  name: 'Iron House',
  staffRole: 'owner',
  privileges: ['members.read', 'plans.manage'],
  timezone: 'Europe/London',
  country: 'GB',
  clockFormat: '24h',
  orgType: 'gym',
  subscription: { status: 'trialing', trialEndsAt: '2099-01-01T00:00:00.000Z' },
};
const version = (n, tag = '0') => `${String(n).padStart(2, '0')}${tag.repeat(14)}`;
const planOf = (runs = {}, over = {}) => {
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ day: n, run: runs[n] ?? null, version: version(n) }));
  const week = days.map((d) => d.run);
  return {
    id: 'r1', name: '5K starter', writtenBy: 'Sam Lee', changedBy: 'Sam Lee', createdAt: '2026-11-05T10:00:00.000Z', updatedAt: '2026-11-05T10:00:00.000Z',
    runs: week.filter((r) => r !== null).length, weekM: week.reduce((t, r) => t + (r !== null && r.kind !== 'walk_run' ? r.m : 0), 0), days, ...over,
  };
};
const refusal = (status, error, message) => Object.assign(new Error(message), { response: { status, data: { error, message } } });

const open = (path = '/console/iron-house/plans/runs/r1', org = ORG) => {
  orgApi.getMine.mockResolvedValue({ data: { orgs: [org], formerOrgs: [] } });
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/console/:orgSlug/plans" element={<p>Meal plans page</p>} />
        <Route path="/console/:orgSlug/plans/runs" element={<RunPlans />} />
        <Route path="/console/:orgSlug/plans/runs/:planId" element={<RunPlans />} />
      </Routes>
    </MemoryRouter>,
  );
};
const dayRow = (n) => within(screen.getByTestId(`day-${String(n)}`));
const box = () => within(screen.getByTestId('day-box'));

beforeEach(() => {
  resetConsoleOrgs();
  for (const fn of Object.values(svc)) fn.mockReset();
  svc.given.mockResolvedValue(NOBODY);
});
afterEach(cleanup);

describe('Fitness plans’ Run plans tab', () => {
  it('lists the gym’s run plans with their week and who gets them, beside the Meal plans tab', async () => {
    svc.list.mockResolvedValue({
      plans: [{ ...planOf({ 1: { kind: 'easy', m: 3000 }, 3: { kind: 'walk_run', index: 0 }, 6: { kind: 'long', m: 8000 } }), givenTo: { everyone: true, groups: ['Beginners'], members: 0 }, gets: 12 }],
    });
    open('/console/iron-house/plans/runs');
    expect(await screen.findByRole('link', { name: '5K starter' })).toBeTruthy();
    expect(screen.getByText('3 runs a week · 11 km · By Sam Lee · Made 5 Nov')).toBeTruthy();
    expect(screen.getByTestId('plan-given').textContent).toBe('Given to everybody and Beginners · 12 get it');
    const tabs = within(screen.getByRole('navigation', { name: 'Kind of plan' }));
    expect(tabs.getByRole('link', { name: 'Run plans' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(tabs.getByRole('link', { name: 'Meal plans' }));
    expect(await screen.findByText('Meal plans page')).toBeTruthy();
  });

  it('with none, says how to write the first; staff without the tick are told who can', async () => {
    svc.list.mockResolvedValue({ plans: [] });
    open('/console/iron-house/plans/runs');
    expect(await screen.findByText('No run plans yet. Write your first one with New run plan.')).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    svc.list.mockRejectedValue(refusal(403, 'forbidden', 'x'));
    open('/console/iron-house/plans/runs');
    expect(await screen.findByText('Only the owner, and staff the owner has given Write fitness plans on the Staff page, can open Fitness plans.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New run plan' })).toBeNull();
  });
});

describe('a run plan’s week', () => {
  it('shows each day as the member’s phone will guide it, in kilometres here and miles in the United States', async () => {
    svc.get.mockResolvedValue(planOf({ 1: { kind: 'easy', m: 3000 }, 3: { kind: 'walk_run', index: 0 }, 5: { kind: 'steady', m: 8000 } }));
    open();
    expect(await screen.findByRole('heading', { name: '5K starter', level: 1 })).toBeTruthy();
    expect(dayRow(1).getByText('Easy run · 3 km')).toBeTruthy();
    expect(dayRow(1).getByText('Easy, conversational pace')).toBeTruthy();
    expect(dayRow(2).getByText('Rest day')).toBeTruthy();
    expect(dayRow(3).getByText(/^Walk and run · Week 1 · Run 1 · 28½\s?min$/)).toBeTruthy();
    expect(dayRow(3).getByText(/^5\smin warm-up walk, then alternate 1\smin running and 1½\smin walking \(8 runs\), then 5\smin cool-down walk$/)).toBeTruthy();
    expect(dayRow(5).getByText('Tempo run · 8 km')).toBeTruthy();
    expect(dayRow(5).getByText('Warm up, 1 km at tempo pace (comfortably hard), cool down')).toBeTruthy();
    expect(screen.getByText('The same week repeats every week. Distances in kilometres.')).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    open(undefined, { ...ORG, country: 'US' });
    expect(await screen.findByText('Easy run · 1.8 mi')).toBeTruthy();
    expect(screen.getByText('The same week repeats every week. Distances in miles.')).toBeTruthy();
  });

  it('Change opens the day’s box under it, and Save sends that day alone, at the version it opened on', async () => {
    const before = planOf({ 1: { kind: 'easy', m: 3000 } });
    svc.get.mockResolvedValue(before);
    svc.putDay.mockResolvedValue(planOf({ 1: { kind: 'easy', m: 3000 }, 3: { kind: 'long', m: 10_000 } }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Wednesday' }));
    expect(dayRow(3).getByTestId('day-box')).toBeTruthy();
    expect(box().getByRole('button', { name: 'Save Wednesday' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(box().getByRole('radio', { name: 'Long run' }));
    expect(box().getByRole('combobox', { name: 'Distance' }).value).toBe('10000');
    fireEvent.change(box().getByRole('combobox', { name: 'Distance' }), { target: { value: '12000' } });
    fireEvent.change(box().getByRole('combobox', { name: 'Distance' }), { target: { value: '10000' } });
    fireEvent.click(box().getByRole('button', { name: 'Save Wednesday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledTimes(1));
    const [gymId, planId, dayNo, body] = svc.putDay.mock.calls[0];
    expect([gymId, planId, dayNo]).toEqual(['g1', 'r1', 3]);
    expect(body).toMatchObject({ version: version(3), run: { kind: 'long', m: 10_000 } });
    expect(body.changeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('Wednesday saved.')).toBeTruthy();
    expect(screen.queryByTestId('day-box')).toBeNull();
    expect(dayRow(3).getByText('Long run · 10 km')).toBeTruthy();
  });

  it('a walk and run picks its Couch to 5K run; a rest day clears the day', async () => {
    svc.get.mockResolvedValue(planOf({ 2: { kind: 'easy', m: 5000 } }));
    svc.putDay.mockResolvedValue(planOf());
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Monday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Walk and run' }));
    fireEvent.change(box().getByRole('combobox', { name: 'Couch to 5K' }), { target: { value: '4' } });
    expect(box().getByTestId('day-detail').textContent).toMatch(/^5\smin warm-up walk, then alternate 1½\smin running and 2\smin walking \(6 runs\)/);
    fireEvent.click(box().getByRole('button', { name: 'Cancel' }));
    expect(svc.putDay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Change Tuesday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Rest day' }));
    expect(box().queryByRole('combobox')).toBeNull();
    fireEvent.click(box().getByRole('button', { name: 'Save Tuesday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledWith('g1', 'r1', 2, expect.objectContaining({ version: version(2), run: null })));
  });

  it('a day somebody else changed meanwhile is refused: the box closes, the page says why and shows the day as it is now', async () => {
    svc.get.mockResolvedValueOnce(planOf()).mockResolvedValue(planOf({ 4: { kind: 'easy', m: 6000 } }, { changedBy: 'Ana' }));
    svc.putDay.mockRejectedValue(refusal(409, 'plan_changed', 'This day was changed by someone else. Open it again to make this change.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Thursday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Easy run' }));
    fireEvent.click(box().getByRole('button', { name: 'Save Thursday' }));
    expect(await screen.findByText('This day was changed by someone else. Open it again to make this change.')).toBeTruthy();
    expect(screen.queryByTestId('day-box')).toBeNull();
    expect(await screen.findByText('Easy run · 6 km')).toBeTruthy();
  });

  it('a change not saved is asked about before anything else is pressed', async () => {
    svc.get.mockResolvedValue(planOf());
    svc.putDay.mockResolvedValue(planOf({ 1: { kind: 'easy', m: 5000 } }));
    svc.list.mockResolvedValue({ plans: [] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Monday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Easy run' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(box().getByText('Save your changes?')).toBeTruthy();
    expect(box().getByText('Your change to Monday isn’t saved yet.')).toBeTruthy();
    fireEvent.click(box().getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'All run plans' }));
    fireEvent.click(box().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledWith('g1', 'r1', 1, expect.objectContaining({ run: { kind: 'easy', m: 5000 } })));
  });

  it('Delete asks first and names how many stop getting it', async () => {
    svc.get.mockResolvedValue(planOf());
    svc.given.mockResolvedValue({ ...NOBODY, gets: 12, groups: [] });
    svc.remove.mockResolvedValue(undefined);
    svc.list.mockResolvedValue({ plans: [] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const ask = within(screen.getByRole('dialog', { name: 'Delete 5K starter?' }));
    expect(await ask.findByText('The 12 members who get it stop getting it. This can’t be undone.')).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Delete plan' }));
    expect(await screen.findByText('5K starter was deleted.')).toBeTruthy();
    expect(svc.remove).toHaveBeenCalledWith('g1', 'r1');
  });
});
