// RUN PLANS IN THE CONSOLE, drawn (ROADMAP Stage 2 24c; spec Part 6 §16.6). Only the network is mocked:
// what staff see is read off the real page.
//
// The worst thing the screen could do: save a run to a day or a week staff did not open, or lay a change
// over one somebody else made meanwhile, so every save is checked against the week, the day and the
// version it was made on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const svc = {
  list: vi.fn(), get: vi.fn(), create: vi.fn(), change: vi.fn(), remove: vi.fn(), putDay: vi.fn(), addWeek: vi.fn(), removeWeek: vi.fn(),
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
const EASY_5K = { kind: 'easy', go: { m: 5000 }, effort: 'easy', note: 'Flat loop round the park.' };
const LONG_40 = { kind: 'long', go: { s: 2400 }, effort: 'easy', note: '' };
const INTERVALS = { kind: 'fast', warmS: 600, reps: { count: 6, each: { m: 400 }, restS: 90 }, coolS: 600, effort: 'hard', note: '' };
const C25K = { kind: 'walk_run', index: 0, effort: 'easy', note: '' };
const REST = { kind: 'rest' };
const version = (w, d) => `${String(w).padStart(2, '0')}${String(d).padStart(2, '0')}000000000000`;
/** `weeks`: one `{ day: run }` a week. */
const planOf = (weeks = [{}], over = {}) => {
  const plan = weeks.map((runs, w) => ({ week: w + 1, days: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ day: d, run: runs[d] ?? null, version: version(w + 1, d) })) }));
  const runs = plan.flatMap((w) => w.days).filter((d) => d.run !== null && d.run.kind !== 'rest').length;
  return {
    id: 'r1', name: '5K starter', units: 'metric', writtenBy: 'Sam Lee', changedBy: 'Sam Lee', createdAt: '2026-11-05T10:00:00.000Z', updatedAt: '2026-11-05T10:00:00.000Z',
    weeks: plan.length, runs, version: 'ab00000000000000', layout: 3, plan, ...over,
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
  it('lists the gym’s run plans with their weeks and who gets them, beside the Meal plans tab', async () => {
    svc.list.mockResolvedValue({ plans: [{ ...planOf([{ 1: C25K, 3: C25K, 6: C25K }, { 1: C25K }]), givenTo: { everyone: true, groups: ['Beginners'], members: 0 }, gets: 12 }] });
    open('/console/iron-house/plans/runs');
    expect(await screen.findByRole('link', { name: '5K starter' })).toBeTruthy();
    expect(screen.getByText('2 weeks · 4 runs · By Sam Lee · Made 5 Nov')).toBeTruthy();
    expect(screen.getByTestId('plan-given').textContent).toBe('Given to everybody and Beginners · 12 get it');
    const tabs = within(screen.getByRole('navigation', { name: 'Kind of plan' }));
    expect(tabs.getByRole('link', { name: 'Run plans' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(tabs.getByRole('link', { name: 'Meal plans' }));
    expect(await screen.findByText('Meal plans page')).toBeTruthy();
  });

  it('New run plan starts from Couch to 5K, a builder or blank, each said in a line', async () => {
    svc.list.mockResolvedValue({ plans: [] });
    svc.create.mockResolvedValue(planOf());
    svc.get.mockResolvedValue(planOf());
    open('/console/iron-house/plans/runs');
    fireEvent.click(await screen.findByRole('button', { name: 'New run plan' }));
    const made = within(screen.getByTestId('new-run-plan'));
    expect(made.getByText('9 weeks, 3 runs a week, for people new to running. The NHS plan, run for run.')).toBeTruthy();
    expect((made.getByRole('radio', { name: /^Couch to 5K/ })).checked).toBe(true);
    fireEvent.change(made.getByRole('textbox'), { target: { value: 'Club 10K' } });
    fireEvent.click(made.getByRole('radio', { name: /^10K plan/ }));
    fireEvent.click(made.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1));
    const [gymId, id, name, start] = svc.create.mock.calls[0];
    expect([gymId, name, start]).toEqual(['g1', 'Club 10K', '10k']);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('with none, says how to write the first; staff without the tick are told who can', async () => {
    svc.list.mockResolvedValue({ plans: [] });
    open('/console/iron-house/plans/runs');
    expect(await screen.findByText('No run plans yet.')).toBeTruthy();
    expect(screen.getByText('Write your first one with New run plan.')).toBeTruthy();
    cleanup();
    resetConsoleOrgs();
    svc.list.mockRejectedValue(refusal(403, 'forbidden', 'x'));
    open('/console/iron-house/plans/runs');
    expect(await screen.findByText('Only the owner, and staff the owner has given Write fitness plans on the Staff page, can open Fitness plans.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New run plan' })).toBeNull();
  });
});

describe('a run plan’s weeks', () => {
  it('shows each day as the coach wrote it: the run, its parts, its effort and the coach’s note; an undecided day says so', async () => {
    svc.get.mockResolvedValue(planOf([{ 1: EASY_5K, 2: REST, 3: INTERVALS, 5: C25K, 7: LONG_40 }]));
    open();
    expect(await screen.findByRole('heading', { name: '5K starter', level: 1 })).toBeTruthy();
    expect(dayRow(1).getByText('Easy run · 5 km')).toBeTruthy();
    expect(dayRow(1).getByText('Easy: you can talk in full sentences.')).toBeTruthy();
    expect(dayRow(1).getByTestId('day-note').textContent).toBe('Coach’s note: Flat loop round the park.');
    expect(dayRow(2).getByText('Rest day')).toBeTruthy();
    expect(dayRow(3).getByText('Interval run · 6 × 400 m')).toBeTruthy();
    expect(dayRow(3).getByText(/^10\smin warm-up, 6 × 400 m with 1 min 30 s recovery, 10\smin cool-down$/)).toBeTruthy();
    expect(dayRow(3).getByText('Hard: only a word or two.')).toBeTruthy();
    expect(dayRow(4).getByText('Not planned yet')).toBeTruthy();
    expect(dayRow(4).getByRole('button', { name: 'Add run on Thursday' }).textContent).toBe('Add run');
    expect(dayRow(5).getByText(/^Walk and run · Week 1 · Run 1 · 28½\smin$/)).toBeTruthy();
    expect(dayRow(7).getByText(/^Long run · 40\smin$/)).toBeTruthy();
    expect(screen.getByText('Each member starts week 1 on the Monday after they get this plan. The plan ends after week 1.')).toBeTruthy();
  });

  it('a run more than 10 % longer than the plan’s longest of the 30 days before it is said beside it, never changed', async () => {
    svc.get.mockResolvedValue(planOf([{ 7: { ...EASY_5K, kind: 'long', go: { m: 5000 } } }, { 7: { ...EASY_5K, kind: 'long', go: { m: 6000 } } }]));
    open();
    await screen.findByRole('heading', { name: '5K starter', level: 1 });
    expect(screen.queryByTestId('too-long')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Week 2' }));
    expect(dayRow(7).getByTestId('too-long').textContent).toBe(
      'This run is more than 10% longer than any run in the 30 days before it in this plan. Big jumps like this raise the risk of injury.',
    );
    expect(dayRow(7).getByText('Long run · 6 km')).toBeTruthy();
  });

  it('Kilometres and Miles: the plan’s units, changed in one press', async () => {
    svc.get.mockResolvedValue(planOf([{ 1: EASY_5K }]));
    svc.change.mockResolvedValue(planOf([{ 1: EASY_5K }], { units: 'imperial' }));
    open();
    const units = within(await screen.findByRole('radiogroup', { name: 'Distances in' }));
    expect(units.getByRole('radio', { name: 'Kilometres' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(units.getByRole('radio', { name: 'Miles' }));
    await waitFor(() => expect(svc.change).toHaveBeenCalledWith('g1', 'r1', { units: 'imperial' }));
    expect(await screen.findByText('Distances are now in miles.')).toBeTruthy();
    expect(dayRow(1).getByText('Easy run · 3.1 mi')).toBeTruthy();
  });

  it('Change opens the day’s box under it; an interval run’s repeats, effort and note are sent for that week and day alone, at the version it opened on', async () => {
    svc.get.mockResolvedValue(planOf([{ 1: EASY_5K }, { 1: EASY_5K }]));
    svc.putDay.mockResolvedValue(planOf([{ 1: EASY_5K }, { 1: EASY_5K, 3: INTERVALS }]));
    open();
    fireEvent.click(await screen.findByRole('tab', { name: 'Week 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add run on Wednesday' }));
    expect(dayRow(3).getByTestId('day-box')).toBeTruthy();
    expect(box().getByRole('button', { name: 'Save Wednesday' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(box().getByRole('radio', { name: 'Interval run' }));
    expect(box().getByRole('combobox', { name: 'Repeats' }).value).toBe('6');
    expect(box().getByRole('radio', { name: 'Hard' }).checked).toBe(true);
    fireEvent.change(box().getByRole('combobox', { name: 'Repeats' }), { target: { value: '8' } });
    fireEvent.change(box().getByRole('combobox', { name: 'Recovery' }), { target: { value: '120' } });
    fireEvent.change(box().getByRole('textbox', { name: 'Coach’s note' }), { target: { value: 'Track, lane 2.' } });
    expect(box().getByTestId('day-detail').textContent).toMatch(/^10\smin warm-up, 8 × 400 m with 2\smin recovery, 10\smin cool-down$/);
    fireEvent.click(box().getByRole('button', { name: 'Save Wednesday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledTimes(1));
    const [gymId, planId, week, day, body] = svc.putDay.mock.calls[0];
    expect([gymId, planId, week, day]).toEqual(['g1', 'r1', 2, 3]);
    expect(body).toMatchObject({ version: version(2, 3), layout: 3, run: { kind: 'fast', warmS: 600, reps: { count: 8, each: { m: 400 }, restS: 120 }, coolS: 600, effort: 'hard', note: 'Track, lane 2.' } });
    expect(body.changeId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('Week 2, Wednesday saved.')).toBeTruthy();
    expect(screen.queryByTestId('day-box')).toBeNull();
  });

  it('a run whose distance or warm-up the list does not offer is shown as it is, never as the list’s first row', async () => {
    const LONG_3300 = { kind: 'long', go: { m: 3300 }, effort: 'easy', note: '' };
    const TEMPO = { kind: 'steady', warmS: 1380, reps: { count: 2, each: { m: 1000 }, restS: 60 }, coolS: 1380, effort: 'steady', note: '' };
    svc.get.mockResolvedValue(planOf([{ 4: TEMPO, 7: LONG_3300 }]));
    svc.putDay.mockResolvedValue(planOf([{ 4: TEMPO, 7: LONG_3300 }]));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Sunday' }));
    const distance = box().getByRole('combobox', { name: 'Distance' });
    expect(distance.value).toBe('3300');
    expect(distance.selectedOptions[0].textContent).toBe('3.3 km');
    // Saved untouched, it stays 3.3 km.
    fireEvent.change(box().getByRole('textbox', { name: 'Coach’s note' }), { target: { value: 'Easy all the way.' } });
    fireEvent.click(box().getByRole('button', { name: 'Save Sunday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledWith('g1', 'r1', 1, 7, expect.objectContaining({ run: { ...LONG_3300, note: 'Easy all the way.' } })));
    await screen.findByText('Week 1, Sunday saved.');
    fireEvent.click(screen.getByRole('button', { name: 'Change Thursday' }));
    for (const name of ['Warm-up', 'Cool-down']) {
      const warm = box().getByRole('combobox', { name });
      expect(warm.value).toBe('1380');
      expect(warm.selectedOptions[0].textContent).toMatch(/^23\smin$/);
    }
  });

  it('in miles, a 5 km run reads 3.1 mi in its list', async () => {
    svc.get.mockResolvedValue(planOf([{ 1: EASY_5K }], { units: 'imperial' }));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change Monday' }));
    const distance = box().getByRole('combobox', { name: 'Distance' });
    expect(distance.value).toBe('5000');
    expect(distance.selectedOptions[0].textContent).toBe('3.1 mi');
  });

  it('an easy run set by time, a walk and run, and a rest day', async () => {
    svc.get.mockResolvedValue(planOf([{}]));
    svc.putDay.mockResolvedValue(planOf([{}]));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add run on Monday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Easy run' }));
    fireEvent.click(box().getByRole('radio', { name: 'Time' }));
    fireEvent.change(box().getByRole('combobox', { name: 'Time' }), { target: { value: '2700' } });
    fireEvent.click(box().getByRole('radio', { name: 'Steady' }));
    fireEvent.click(box().getByRole('button', { name: 'Save Monday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledWith('g1', 'r1', 1, 1, expect.objectContaining({ run: { kind: 'easy', go: { s: 2700 }, effort: 'steady', note: '' } })));
    fireEvent.click(screen.getByRole('button', { name: 'Add run on Tuesday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Walk and run' }));
    fireEvent.change(box().getByRole('combobox', { name: 'Couch to 5K' }), { target: { value: '4' } });
    expect(box().getByTestId('day-detail').textContent).toMatch(/^5\smin warm-up walk, then alternate 1½\smin running and 2\smin walking \(6 runs\)/);
    fireEvent.click(box().getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add run on Wednesday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Rest day' }));
    expect(box().queryByRole('combobox')).toBeNull();
    expect(box().queryByRole('textbox')).toBeNull();
    fireEvent.click(box().getByRole('button', { name: 'Save Wednesday' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenLastCalledWith('g1', 'r1', 1, 3, expect.objectContaining({ version: version(1, 3), run: { kind: 'rest' } })));
    expect(svc.putDay).toHaveBeenCalledTimes(2);
  });

  it('copies a week to the end, adds a blank one, and removes a week only once asked, each at the plan’s version', async () => {
    svc.get.mockResolvedValue(planOf([{ 1: EASY_5K }, { 1: EASY_5K }]));
    svc.addWeek.mockResolvedValue(planOf([{ 1: EASY_5K }, { 1: EASY_5K }, { 1: EASY_5K }], { version: 'cd00000000000000' }));
    svc.removeWeek.mockResolvedValue(planOf([{ 1: EASY_5K }, { 1: EASY_5K }]));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate week 1' }));
    await waitFor(() => expect(svc.addWeek).toHaveBeenCalledWith('g1', 'r1', expect.objectContaining({ version: 'ab00000000000000', copyOf: 1 })));
    expect(await screen.findByText('Week 3 added, a copy of week 1.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Week 3' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Remove week 3' }));
    const ask = within(screen.getByRole('dialog', { name: 'Remove week 3?' }));
    expect(ask.getByText('Its runs are removed too.')).toBeTruthy();
    expect(svc.removeWeek).not.toHaveBeenCalled();
    fireEvent.click(ask.getByRole('button', { name: 'Remove week' }));
    await waitFor(() => expect(svc.removeWeek).toHaveBeenCalledWith('g1', 'r1', 3, expect.objectContaining({ version: 'cd00000000000000' })));
    expect(await screen.findByText('Week 3 removed.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add an empty week' }));
    await waitFor(() => expect(svc.addWeek).toHaveBeenLastCalledWith('g1', 'r1', expect.objectContaining({ copyOf: null })));
  });

  it('a day somebody else changed meanwhile is refused: the box closes, the page says why and shows the plan as it is now', async () => {
    svc.get.mockResolvedValueOnce(planOf()).mockResolvedValue(planOf([{ 4: { ...EASY_5K, go: { m: 6000 } } }], { changedBy: 'Ana' }));
    svc.putDay.mockRejectedValue(refusal(409, 'plan_changed', 'This plan was changed by someone else. Open it again to make this change.'));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add run on Thursday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Easy run' }));
    fireEvent.click(box().getByRole('button', { name: 'Save Thursday' }));
    expect(await screen.findByText('This plan was changed by someone else. Open it again to make this change.')).toBeTruthy();
    expect(screen.queryByTestId('day-box')).toBeNull();
    expect(await screen.findByText('Easy run · 6 km')).toBeTruthy();
  });

  it('a change not saved is asked about before anything else is pressed', async () => {
    svc.get.mockResolvedValue(planOf());
    svc.putDay.mockResolvedValue(planOf([{ 1: EASY_5K }]));
    svc.list.mockResolvedValue({ plans: [] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add run on Monday' }));
    fireEvent.click(box().getByRole('radio', { name: 'Easy run' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    expect(box().getByText('Save your changes?')).toBeTruthy();
    expect(box().getByText('Your change to Monday isn’t saved yet.')).toBeTruthy();
    fireEvent.click(box().getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'All run plans' }));
    fireEvent.click(box().getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.putDay).toHaveBeenCalledWith('g1', 'r1', 1, 1, expect.objectContaining({ run: expect.objectContaining({ kind: 'easy', go: { m: 5000 } }) })));
  });

  it('Delete asks first and names how many stop getting it', async () => {
    svc.get.mockResolvedValue(planOf());
    svc.given.mockResolvedValue({ ...NOBODY, gets: 12 });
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
