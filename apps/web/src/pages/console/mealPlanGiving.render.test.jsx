// A MEAL OR RUN PLAN GIVEN TO THE PEOPLE TICKED, drawn (ROADMAP Stage 2 24a-ii, 24c; spec Part 6 §16.6):
// the Members bar's Fitness plan box and a person's page. Only the network is mocked.
//
// The worst thing the screen could do: give a plan to somebody who was not ticked, or give one kind of
// plan through the other's calls, so each press is checked to send exactly the selection the box was
// opened for, to the picked plan's own kind.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MEMBER_LIST_SELECTION_CHANGED_WORDS } from '@app/shared';
import { pickLine } from '../../test-pickers';

const meals = { list: vi.fn(), previewSelected: vi.fn(), giveSelected: vi.fn(), forRecord: vi.fn() };
const runs = { list: vi.fn(), previewSelected: vi.fn(), giveSelected: vi.fn(), forRecord: vi.fn() };
vi.mock('../../api/mealPlansApi', () => ({ mealPlansService: meals }));
vi.mock('../../api/runPlansApi', () => ({ runPlansService: runs }));

const { GivePlanSheet, PersonPlans } = await import('./MealPlanGiving');

const WORDS = { person: 'member', people: 'members' };
const MEAL_PLANS = { plans: [{ id: 'p1', name: 'Lean week' }, { id: 'p2', name: 'Muscle week' }] };
const RUN_PLANS = { plans: [{ id: 'r1', name: '5K starter' }] };
const TICKED = { kind: 'ticked', entryIds: ['e1', 'e2', 'e3'] };
const sheet = () => within(screen.getByTestId('give-plan'));

beforeEach(() => {
  for (const fn of [...Object.values(meals), ...Object.values(runs)]) fn.mockReset();
});
afterEach(cleanup);

describe('the Members bar’s Fitness plan box', () => {
  it('lists meal plans and run plans, names who will get the one picked, then gives it to the ticked people and nobody else', async () => {
    meals.list.mockResolvedValue(MEAL_PLANS);
    runs.list.mockResolvedValue(RUN_PLANS);
    meals.previewSelected.mockResolvedValue({
      plan: { id: 'p2', name: 'Muscle week' }, groupName: null, count: 2, people: [{ entryId: 'e1', name: 'Ann Lee' }, { entryId: 'e2', name: 'Bob Ray' }],
      switching: 1, replaces: null, gone: 1, already: 0,
    });
    meals.giveSelected.mockResolvedValue({ count: 2, plan: 'Muscle week' });
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <GivePlanSheet gymId="g1" gymSlug="iron-house" selection={TICKED} words={WORDS} onClose={onClose} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Assign a fitness plan')).toBeTruthy();
    const field = await sheet().findByRole('combobox', { name: 'Plan' });
    fireEvent.click(field);
    const lines = (group) => within(screen.getByRole('group', { name: group })).getAllByRole('option').map((line) => line.textContent);
    expect([lines('Meal plans'), lines('Run plans')]).toEqual([['Lean week', 'Muscle week'], ['5K starter']]);
    fireEvent.click(field);
    expect(sheet().getByRole('button', { name: 'Give it' }).hasAttribute('disabled')).toBe(true);
    pickLine('Plan', 'Muscle week', sheet());
    expect(await sheet().findByText('2 members will get Muscle week:')).toBeTruthy();
    expect(sheet().getByText('Ann Lee')).toBeTruthy();
    expect(sheet().getByText('1 of them gets another meal plan now. Muscle week takes its place.')).toBeTruthy();
    expect(sheet().getByText('1 is no longer on your list and won’t get it.')).toBeTruthy();
    expect(meals.previewSelected).toHaveBeenCalledWith('g1', 'p2', TICKED);
    fireEvent.click(sheet().getByRole('button', { name: 'Give to 2 members' }));
    expect(await sheet().findByText('Muscle week given to 2 members.')).toBeTruthy();
    expect(meals.giveSelected).toHaveBeenCalledTimes(1);
    expect(meals.giveSelected).toHaveBeenCalledWith('g1', 'p2', TICKED);
    expect(runs.giveSelected).not.toHaveBeenCalled();
    expect(sheet().getByRole('link', { name: 'View Muscle week' }).getAttribute('href')).toBe('/console/iron-house/plans/p2');
    fireEvent.click(sheet().getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('a run plan picked is given through the run plans’ own calls, and opens on Run plans', async () => {
    meals.list.mockResolvedValue(MEAL_PLANS);
    runs.list.mockResolvedValue(RUN_PLANS);
    runs.previewSelected.mockResolvedValue({ plan: { id: 'r1', name: '5K starter' }, groupName: null, count: 3, people: [], switching: 1, replaces: null, gone: 0, already: 0 });
    runs.giveSelected.mockResolvedValue({ count: 3, plan: '5K starter' });
    render(
      <MemoryRouter>
        <GivePlanSheet gymId="g1" gymSlug="iron-house" selection={TICKED} words={WORDS} onClose={() => {}} />
      </MemoryRouter>,
    );
    await sheet().findByRole('combobox', { name: 'Plan' });
    pickLine('Plan', '5K starter', sheet());
    expect(await sheet().findByText('1 of them gets another run plan now. 5K starter takes its place.')).toBeTruthy();
    expect(runs.previewSelected).toHaveBeenCalledWith('g1', 'r1', TICKED);
    fireEvent.click(sheet().getByRole('button', { name: 'Give to 3 members' }));
    expect(await sheet().findByText('5K starter given to 3 members.')).toBeTruthy();
    expect(runs.giveSelected).toHaveBeenCalledWith('g1', 'r1', TICKED);
    expect(meals.previewSelected).not.toHaveBeenCalled();
    expect(meals.giveSelected).not.toHaveBeenCalled();
    expect(sheet().getByRole('link', { name: 'View 5K starter' }).getAttribute('href')).toBe('/console/iron-house/plans/runs/r1');
  });

  it('a Select all whose people changed gives nobody anything and says so', async () => {
    meals.list.mockResolvedValue(MEAL_PLANS);
    runs.list.mockResolvedValue(RUN_PLANS);
    const moved = Object.assign(new Error('changed'), {
      response: { status: 409, data: { error: 'selection_changed', message: 'x', count: 5, digest: 'a'.repeat(64) } },
    });
    runs.previewSelected.mockRejectedValue(moved);
    const onSelectionChanged = vi.fn();
    render(
      <MemoryRouter>
        <GivePlanSheet gymId="g1" gymSlug="iron-house" selection={{ kind: 'all', filter: {}, count: 4, digest: 'b'.repeat(64) }} words={WORDS} onSelectionChanged={onSelectionChanged} onClose={() => {}} />
      </MemoryRouter>,
    );
    await sheet().findByRole('combobox', { name: 'Plan' });
    pickLine('Plan', '5K starter', sheet());
    expect(await sheet().findByText(MEMBER_LIST_SELECTION_CHANGED_WORDS)).toBeTruthy();
    expect(onSelectionChanged).toHaveBeenCalledWith({ count: 5, digest: 'a'.repeat(64) });
    expect(runs.giveSelected).not.toHaveBeenCalled();
  });

  it('with no plans of either kind yet, opens Fitness plans to write one', async () => {
    meals.list.mockResolvedValue({ plans: [] });
    runs.list.mockResolvedValue({ plans: [] });
    render(
      <MemoryRouter>
        <GivePlanSheet gymId="g1" gymSlug="iron-house" selection={TICKED} words={WORDS} onClose={() => {}} />
      </MemoryRouter>,
    );
    expect(await sheet().findByText('You have no meal plans or run plans yet.')).toBeTruthy();
    expect(sheet().getByRole('link', { name: 'Open Fitness plans' }).getAttribute('href')).toBe('/console/iron-house/plans');
  });
});

describe('a person’s page', () => {
  it('names the meal plan and the run plan they get and why, and Change opens that kind’s box for them alone', async () => {
    meals.forRecord.mockResolvedValue({ plan: { id: 'p1', name: 'Lean week' }, through: { kind: 'membership_type', name: 'Gold Monthly' } });
    runs.forRecord.mockResolvedValue({ plan: { id: 'r1', name: '5K starter' }, through: { kind: 'everyone', name: null } });
    runs.list.mockResolvedValue({ plans: [{ id: 'r1', name: '5K starter' }, { id: 'r2', name: '10K builder' }] });
    runs.previewSelected.mockResolvedValue({ plan: { id: 'r2', name: '10K builder' }, groupName: null, count: 1, people: [], switching: 1, replaces: null, gone: 0, already: 0 });
    render(
      <MemoryRouter>
        <PersonPlans gymId="g1" gymSlug="iron-house" entryId="e7" words={WORDS} readOnly={false} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Fitness plans')).toBeTruthy();
    const meal = within(screen.getByTestId('person-meal-plan'));
    const run = within(screen.getByTestId('person-run-plan'));
    expect((await meal.findByRole('link', { name: 'Lean week' })).getAttribute('href')).toBe('/console/iron-house/plans/p1');
    expect(meal.getByText('From their Gold Monthly membership')).toBeTruthy();
    expect((await run.findByRole('link', { name: '5K starter' })).getAttribute('href')).toBe('/console/iron-house/plans/runs/r1');
    expect(run.getByText('Given to everybody')).toBeTruthy();
    fireEvent.click(run.getByRole('button', { name: 'Change run plan' }));
    expect(screen.getByText('Assign run plan')).toBeTruthy();
    await sheet().findByRole('combobox', { name: 'Run plan' });
    expect(meals.list).not.toHaveBeenCalled();
    pickLine('Run plan', '10K builder', sheet());
    expect(runs.previewSelected).toHaveBeenCalledWith('g1', 'r2', { kind: 'ticked', entryIds: ['e7'] });
    expect(meals.previewSelected).not.toHaveBeenCalled();
  });

  it('with none, says so for each kind and offers Assign', async () => {
    meals.forRecord.mockResolvedValue({ plan: null, through: null });
    runs.forRecord.mockResolvedValue({ plan: null, through: null });
    render(
      <MemoryRouter>
        <PersonPlans gymId="g1" gymSlug="iron-house" entryId="e7" words={WORDS} readOnly={false} />
      </MemoryRouter>,
    );
    const meal = within(screen.getByTestId('person-meal-plan'));
    const run = within(screen.getByTestId('person-run-plan'));
    expect(await meal.findByText('No meal plan assigned.')).toBeTruthy();
    expect(meal.getByRole('button', { name: 'Assign meal plan' })).toBeTruthy();
    expect(await run.findByText('No run plan assigned.')).toBeTruthy();
    expect(run.getByRole('button', { name: 'Assign run plan' })).toBeTruthy();
  });
});
