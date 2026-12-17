// Where a business picks its website's look (ROADMAP Stage 2 item 29, Q3; Q13-a): the four still looks drawn small in the
// colour picked, and each style shown by its own first drawing for the business's kind.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LookPicker } from './GymPageLook';

afterEach(cleanup);

const pick = (props) => {
  const onChange = vi.fn();
  render(<LookPicker value="clean" colour="orange" orgType="gym" disabled={false} onChange={onChange} {...props} />);
  return onChange;
};
const choice = (name) => within(screen.getByRole('radiogroup', { name: 'Look' })).getByRole('radio', { name: new RegExp(`^${name}`) });

describe('the looks to pick from', () => {
  it('the four still looks, then Comic with the line that says what it is', () => {
    pick();
    expect(within(screen.getByRole('radiogroup', { name: 'Look' })).getAllByRole('radio').map((r) => r.querySelector('.c-w6').textContent)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic']);
    expect(choice('Comic').textContent).toContain('A hand-drawn comic of a first visit, drawn for your kind of business. It moves as visitors scroll.');
  });

  it.each([
    ['pilates_studio', 'pilates_studio'],
    ['clinic', 'personal_trainer'],
    [undefined, 'gym'],
  ])('Comic is shown by the first drawing a %s website would have', (orgType, kind) => {
    pick({ orgType });
    const img = choice('Comic').querySelector('img');
    expect(img.getAttribute('src')).toMatch(new RegExp(`/comic/${kind}/thumb\\.webp$`));
    // A drawing of the look, not something to be read out: the look's name says it.
    expect(img.getAttribute('alt')).toBe('');
  });

  it('pressing Comic picks it', () => {
    const onChange = pick();
    fireEvent.click(choice('Comic'));
    expect(onChange).toHaveBeenCalledWith('comic');
  });
});
